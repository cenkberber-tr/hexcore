// After you lock in: the client's big splash in its ring, the skin's name, a dot per skin and
// the skin carousel under it. As in the client, the arrows and tiles browse every skin (the
// strip wraps round), an owned one is picked as it comes to the middle, and one you don't own
// shows its splash with a lock.
import { useEffect, useMemo, useState } from "react";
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
  const n = skins.length;
  const chosenAt = Math.max(0, skins.findIndex((s) => s.id === selectedSkinId || (selectedSkinId === 0 && s.isBase) || (selectedSkinId === championId * 1000 && s.isBase)));
  // As in the client, the carousel browses every skin, owned or not: the one in the middle is
  // shown big; picking happens only for owned ones. It follows the chosen skin when that changes.
  const [viewAt, setViewAt] = useState(chosenAt);
  const [follow, setFollow] = useState({ chosenAt, n });
  if (follow.chosenAt !== chosenAt || follow.n !== n) {
    setFollow({ chosenAt, n });
    setViewAt(chosenAt);
  }
  const at = n ? ((viewAt % n) + n) % n : 0;
  const viewed = skins[at];
  const splashId = viewed?.id ?? championId * 1000;
  // The direction of the last move, so the tiles slide the right way.
  const [dir, setDir] = useState<1 | -1>(1);

  const show = (i: number) => {
    if (!n) return;
    const next = ((i % n) + n) % n;
    setViewAt(next);
    const s = skins[next];
    if (s?.unlocked && s.id !== skins[chosenAt]?.id) {
      void calls.selection({ selectedSkinId: s.id }).catch((e) => notify.error(t("Could not change the skin"), errorMessage(e)));
    }
  };
  const step = (d: 1 | -1) => {
    setDir(d);
    show(at + d);
  };
  // Five tiles round the one in the middle; with more than five skins the ends wrap round.
  const wrap = n > 5;
  const offsets = wrap ? [-2, -1, 0, 1, 2] : skins.map((_, i) => i - at);
  const tiles = offsets.map((o) => ({ o, i: wrap ? (((at + o) % n) + n) % n : at + o }));

  return (
    <>
      {/* The splash in its ring, sharp in the middle and fading out to the edges. */}
      <AnimatePresence initial={false}>
        <motion.div
          key={splashId}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3, ease: EASE }}
          className="pointer-events-none absolute left-[330px] top-[90px] h-[410px] w-[620px]"
          style={{ WebkitMaskImage: "radial-gradient(ellipse 50% 50% at 50% 50%, #000 62%, transparent 100%)" }}
        >
          <GameImage src={skinSplashUrl(splashId)} alt="" className="h-full w-full object-cover" />
        </motion.div>
      </AnimatePresence>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={viewed?.name ?? championName}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="pointer-events-none absolute inset-x-0 top-[460px] text-center font-display text-[18px] font-bold italic tracking-[0.025em] text-[#f0e6d2] [text-shadow:0_0_6px_rgba(1,10,19,.9)]"
        >
          {viewed && !viewed.isBase ? viewed.name : championName}
        </motion.div>
      </AnimatePresence>
      {n > 1 && (
        <div className="absolute inset-x-0 top-[492px] flex justify-center gap-[7px]">
          {skins.map((s, i) => (
            <span key={s.id} className={`block h-[6px] w-[6px] rounded-full border transition-colors duration-200 ${i === at ? "border-[#c8aa6e] bg-[#c8aa6e]" : "border-[#785a28] bg-transparent"}`} />
          ))}
        </div>
      )}
      {n > 0 && (
        <div className="absolute inset-x-0 top-[512px] flex items-center justify-center gap-[14px]">
          <button type="button" onClick={() => step(-1)} disabled={n < 2} aria-label={t("Previous")} className="text-[#c8aa6e] transition-colors hover:text-[#f0e6d2] disabled:opacity-30">
            <ChevronLeft size={26} strokeWidth={1.5} />
          </button>
          <div className="relative flex h-[64px] items-center gap-[14px] overflow-hidden">
            <AnimatePresence initial={false} mode="popLayout" custom={dir}>
              {tiles.map(({ o, i }) => {
                const s = skins[i]!;
                const center = o === 0;
                const chosen = i === chosenAt;
                return (
                  <motion.button
                    // Keyed by skin: a tile leaving one end slides out and the next slides in.
                    key={s.id}
                    layout
                    custom={dir}
                    initial={{ opacity: 0, x: dir * 40 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: dir * -40 }}
                    type="button"
                    title={s.unlocked ? s.name : `${s.name} · ${t("Not owned")}`}
                    onClick={() => {
                      setDir(o < 0 ? -1 : 1);
                      show(i);
                    }}
                    transition={{ duration: 0.22, ease: EASE }}
                    className={`relative shrink-0 border ${center ? "h-[64px] w-[116px]" : "h-[50px] w-[72px]"} ${
                      center && s.unlocked ? "border-[#c8aa6e]" : chosen ? "border-[#c8aa6e]" : "border-[#3c3c41]"
                    }`}
                  >
                    <span className="absolute inset-0 overflow-hidden">
                      <GameImage
                        src={s.tilePath ? lcuAssetUrl(s.tilePath) : skinSplashUrl(s.id)}
                        alt=""
                        className={`h-full w-full object-cover transition-[filter] duration-200 ${s.unlocked ? "" : center ? "brightness-[0.35]" : "brightness-50 grayscale-[0.4]"}`}
                      />
                    </span>
                    {/* Not owned: a lock on the tile's lower edge; in the middle, a big one over it. */}
                    {!s.unlocked &&
                      (center ? (
                        <span className="absolute left-1/2 top-1/2 flex h-[30px] w-[30px] -translate-x-1/2 -translate-y-1/2 rotate-45 items-center justify-center border border-[#c8aa6e] bg-[#010a13]/60">
                          <Lock size={14} className="-rotate-45 text-[#c8aa6e]" />
                        </span>
                      ) : (
                        <Lock size={12} className="absolute -bottom-[7px] left-1/2 -translate-x-1/2 text-[#c8aa6e] [filter:drop-shadow(0_0_2px_#010a13)]" />
                      ))}
                  </motion.button>
                );
              })}
            </AnimatePresence>
          </div>
          <button type="button" onClick={() => step(1)} disabled={n < 2} aria-label={t("Next")} className="text-[#c8aa6e] transition-colors hover:text-[#f0e6d2] disabled:opacity-30">
            <ChevronRight size={26} strokeWidth={1.5} />
          </button>
        </div>
      )}
    </>
  );
}
