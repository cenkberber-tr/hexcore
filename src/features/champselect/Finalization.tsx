// After you lock in: the client's big splash in its ring, the skin's name, a dot per skin and
// the skin carousel under it. Owned skins are picked with a click (or the arrows); the others
// show their lock, as in the client.
import { useEffect, useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { GameImage } from "@/components/ui";
import { EASE } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import type { ChampSelectCalls } from "./model";

interface CarouselSkin {
  id: number;
  name: string;
  unlocked: boolean;
  disabled?: boolean;
  isBase?: boolean;
  tilePath?: string;
  championId?: number;
}

/** The skins to choose from: the client's carousel, or in the sample draft every skin of the champion. */
export function useCarousel(championId: number, sample: boolean): CarouselSkin[] {
  const { data, refetch } = useLcuQuery<CarouselSkin[]>(!sample && championId ? "/lol-champ-select/v1/skin-carousel-skins" : null, {
    refetchOn: ["/lol-champ-select/v1/skin-carousel-skins"],
  });
  // A new champion (bench swap, reroll, trade) doesn't always send a carousel event.
  useEffect(() => {
    if (sample || !championId) return;
    const ids = [0, 600, 1500, 3000].map((ms) => window.setTimeout(() => void refetch(), ms));
    return () => ids.forEach((id) => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [championId, sample]);
  const { data: skins } = useGameData<Record<string, { id: number; name: string; tilePath?: string; isBase?: boolean }>>(sample ? "skins.json" : null);
  return useMemo(() => {
    if (sample) {
      return Object.values(skins ?? {})
        .filter((s) => Math.floor(s.id / 1000) === championId)
        .map((s, i) => ({ id: s.id, name: s.name, tilePath: s.tilePath, isBase: s.isBase, unlocked: i % 3 !== 2, championId }));
    }
    return (data ?? []).filter((s) => !s.disabled && (!s.championId || s.championId === championId));
  }, [sample, skins, data, championId]);
}

export function Finalization({ championId, championName, selectedSkinId, calls, sample }: { championId: number; championName: string; selectedSkinId: number; calls: ChampSelectCalls; sample: boolean }) {
  const skins = useCarousel(championId, sample);
  const at = Math.max(0, skins.findIndex((s) => s.id === selectedSkinId || (selectedSkinId === 0 && s.isBase) || (selectedSkinId === championId * 1000 && s.isBase)));
  const current = skins[at];
  const splashId = current?.id ?? championId * 1000;

  const choose = (i: number) => {
    const s = skins[i];
    if (!s || !s.unlocked || s.id === current?.id) return;
    void calls.selection({ selectedSkinId: s.id }).catch((e) => notify.error(t("Could not change the skin"), errorMessage(e)));
  };
  const step = (d: 1 | -1) => {
    for (let i = at + d; i >= 0 && i < skins.length; i += d) {
      if (skins[i]!.unlocked) return choose(i);
    }
  };
  // Five thumbnails, the chosen skin in the middle.
  const from = Math.max(0, Math.min(at - 2, skins.length - 5));
  const shown = skins.slice(from, from + 5);

  return (
    <>
      {/* The splash in its ring, sharp in the middle and fading out to the edges. */}
      <AnimatePresence initial={false}>
        <motion.div
          key={splashId}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.4, ease: EASE }}
          className="pointer-events-none absolute left-[330px] top-[90px] h-[410px] w-[620px]"
          style={{ WebkitMaskImage: "radial-gradient(ellipse 50% 50% at 50% 50%, #000 62%, transparent 100%)" }}
        >
          <GameImage src={skinSplashUrl(splashId)} alt="" className="h-full w-full object-cover" />
        </motion.div>
      </AnimatePresence>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={current?.name ?? championName}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="pointer-events-none absolute inset-x-0 top-[460px] text-center font-display text-[18px] font-bold italic tracking-[0.025em] text-[#f0e6d2] [text-shadow:0_0_6px_rgba(1,10,19,.9)]"
        >
          {current && !current.isBase ? current.name : championName}
        </motion.div>
      </AnimatePresence>
      {skins.length > 1 && (
        <div className="absolute inset-x-0 top-[492px] flex justify-center gap-[6px]">
          {skins.map((s, i) => (
            <span key={s.id} className={`block h-[6px] w-[6px] rounded-full border transition-colors duration-200 ${i === at ? "border-[#f0e6d2] bg-[#f0e6d2]" : "border-[#785a28] bg-transparent"}`} />
          ))}
        </div>
      )}
      {skins.length > 0 && (
        <div className="absolute inset-x-0 top-[512px] flex items-center justify-center gap-[14px]">
          <button type="button" onClick={() => step(-1)} aria-label={t("Previous")} className="text-[#c8aa6e] transition-colors hover:text-[#f0e6d2]">
            <ChevronLeft size={26} strokeWidth={1.5} />
          </button>
          <div className="flex items-center gap-[14px]">
            {shown.map((s) => {
              const i = skins.indexOf(s);
              const on = i === at;
              return (
                <motion.button
                  key={s.id}
                  layout
                  type="button"
                  title={s.unlocked ? s.name : `${s.name} · ${t("Not owned")}`}
                  onClick={() => choose(i)}
                  transition={{ duration: 0.25, ease: EASE }}
                  className={`relative overflow-hidden border ${on ? "h-[64px] w-[116px] border-[#c8aa6e]" : "h-[50px] w-[72px] border-[#3c3c41]"} ${s.unlocked ? "" : "cursor-default"}`}
                >
                  <GameImage src={s.tilePath ? lcuAssetUrl(s.tilePath) : skinSplashUrl(s.id)} alt="" className={`h-full w-full object-cover ${s.unlocked ? "" : "brightness-50 grayscale-[0.4]"}`} />
                  {!s.unlocked && <Lock size={12} className="absolute bottom-[3px] left-1/2 -translate-x-1/2 text-[#c8aa6e]" />}
                </motion.button>
              );
            })}
          </div>
          <button type="button" onClick={() => step(1)} aria-label={t("Next")} className="text-[#c8aa6e] transition-colors hover:text-[#f0e6d2]">
            <ChevronRight size={26} strokeWidth={1.5} />
          </button>
        </div>
      )}
    </>
  );
}
