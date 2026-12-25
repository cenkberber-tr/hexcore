// After you lock in: the client's big splash in its ring, the skin's name, a dot per skin and
// the skin carousel under it. As in the client, the arrows and tiles browse every skin (the
// strip wraps round), and a skin you don't own shows its splash with a lock unless Rose is connected.
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { GameImage } from "@/components/ui";
import { EASE } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { carouselOffsets, carouselStep, tilePlace, wrapAt } from "@/lib/skinTiles";
import { errorMessage } from "@/lib/format";
import { playSound, type SoundName } from "@/lib/sounds";
import { useGameData } from "@/lib/gameData";
import { selectSkinInClient } from "@/lib/clientBridge";
import { roseSend, useRoseStatus } from "@/lib/rose";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { CS_ART } from "./art";
import { AbilitiesButton, AbilityPreviews, useAbilities } from "./AbilityPreviews";
import { ChromaPicker, type CarouselSkin } from "./ChromaPicker";
import type { ChampSelectCalls } from "./model";

/** The skins and the abilities take each other's place; only what stands on them takes the pointer. */
const SWITCH = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0, pointerEvents: "none" as const },
  transition: { duration: 0.2, ease: EASE },
  className: "pointer-events-none absolute inset-0 [&>*:not(.pointer-events-none)]:pointer-events-auto",
};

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
  const { data: skins } = useGameData<Record<string, { id: number; name: string; tilePath?: string; isBase?: boolean; chromaPath?: string | null; chromas?: { id: number; name: string; chromaPath?: string; colors?: string[] }[] }>>(sample ? "skins.json" : null);
  return useMemo(() => {
    if (sample) {
      return Object.values(skins ?? {})
        .filter((s) => Math.floor(s.id / 1000) === championId)
        .map((s, i) => ({ id: s.id, name: s.name, tilePath: s.tilePath, isBase: s.isBase, unlocked: i % 3 !== 2, championId, chromaPreviewPath: s.chromaPath, childSkins: s.chromas?.map((c, k) => ({ id: c.id, name: c.name, colors: c.colors, chromaPreviewPath: c.chromaPath, unlocked: i % 3 !== 2 && k % 3 !== 2 })) }));
    }
    return (data ?? []).filter((s) => !s.disabled && (!s.championId || s.championId === championId));
  }, [sample, skins, data, championId]);
}

export function Finalization({ championId, championName, selectedSkinId, calls, sample }: { championId: number; championName: string; selectedSkinId: number; calls: ChampSelectCalls; sample: boolean }) {
  const roseConnected = useRoseStatus().connected && !sample;
  const carouselSkins = useCarousel(championId, sample);
  // Rose makes every skin selectable in its own champion-select carousel. Mirror that only while
  // its bridge is connected; otherwise keep the ownership reported by the League client.
  const skins = useMemo(
    () => roseConnected
      ? carouselSkins.map((s) => ({ ...s, unlocked: true, childSkins: s.childSkins?.map((c) => ({ ...c, unlocked: true })) }))
      : carouselSkins,
    [carouselSkins, roseConnected],
  );
  const n = skins.length;
  const rosePinTimer = useRef<number | null>(null);
  const roseSelectionSequence = useRef(0);
  const roseRequestedSkinId = useRef<number | null>(null);
  const [roseChosenSkinId, setRoseChosenSkinId] = useState<number | null>(null);
  const roseSendQueue = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => () => {
    roseSelectionSequence.current += 1;
    if (rosePinTimer.current !== null) window.clearInterval(rosePinTimer.current);
  }, []);
  useEffect(() => {
    if (!roseConnected && rosePinTimer.current !== null) {
      window.clearInterval(rosePinTimer.current);
      rosePinTimer.current = null;
      roseSelectionSequence.current += 1;
      roseRequestedSkinId.current = null;
      setRoseChosenSkinId(null);
    }
  }, [roseConnected]);
  useEffect(() => {
    roseSelectionSequence.current += 1;
    roseRequestedSkinId.current = null;
    setRoseChosenSkinId(null);
    if (rosePinTimer.current !== null) {
      window.clearInterval(rosePinTimer.current);
      rosePinTimer.current = null;
    }
  }, [championId]);
  // Behind the chroma preview: the ground of the map being played (Summoner's Rift, the Abyss…).
  const { data: flow } = useLcuQuery<{ map?: { assets?: Record<string, string> } }>(sample ? null : "/lol-gameflow/v1/session");
  const groundPath = flow?.map?.assets?.["champ-select-flyout-background"];
  const ground = lcuAssetUrl(groundPath && `/${groundPath.replace(/^\//, "")}`) ?? CS_ART.chromaGround;
  const chosenAt = Math.max(0, skins.findIndex((s) => s.id === selectedSkinId || s.childSkins?.some((c) => c.id === selectedSkinId) || (selectedSkinId === 0 && s.isBase) || (selectedSkinId === championId * 1000 && s.isBase)));
  // The carousel browses every skin. Without Rose, only owned skins can be picked; with Rose,
  // unowned skins can be picked too. It follows the chosen skin when that changes.
  // `pos` counts on past the ends (the carousel goes round), so a tile keeps its name while it moves.
  const [pos, setPos] = useState(chosenAt);
  const [follow, setFollow] = useState({ chosenAt, n });
  if (follow.chosenAt !== chosenAt || follow.n !== n) {
    setFollow({ chosenAt, n });
    setPos(follow.n === n && n ? pos + carouselStep(wrapAt(pos, n), chosenAt, n) : chosenAt);
  }
  const at = wrapAt(pos, n);
  const viewed = skins[at];
  const splashId = viewed?.id ?? championId * 1000;

  const pickSkin = (id: number, baseSkin = viewed) => {
    const chroma = baseSkin?.childSkins?.find((c) => c.id === id);
    void (async () => {
      if (roseConnected && baseSkin?.name) {
        const sequence = ++roseSelectionSequence.current;
        roseRequestedSkinId.current = id;
        setRoseChosenSkinId(id);
        if (rosePinTimer.current !== null) window.clearInterval(rosePinTimer.current);
        let announceSkinName = true;
        const selectInRose = () => {
          // Rose 1.6.3's text monitor can report the default skin again after Hexcore's pick.
          // Its chroma-selection route writes the requested numeric ID to the same state that
          // the injector reads, so reassert the final pick while this champion-select is active.
          const payload = {
              type: "chroma-selection",
              skinId: id,
              chromaId: id,
              chromaName: chroma?.name ?? baseSkin.name,
              championId,
              baseSkinId: baseSkin.id,
              timestamp: Date.now(),
          };
          const shouldAnnounceSkinName = announceSkinName;
          announceSkinName = false;
          roseSendQueue.current = roseSendQueue.current.catch(() => undefined);
          if (shouldAnnounceSkinName) {
            roseSendQueue.current = roseSendQueue.current.then(() => roseSend({
              type: "skin-hover",
              skin: baseSkin.name,
              timestamp: Date.now(),
            }));
          }
          roseSendQueue.current = roseSendQueue.current
            .then(() => roseSend(payload))
            .catch((e: unknown) => {
              if (sequence === roseSelectionSequence.current) console.warn("[Hexcore] Rose skin selection could not be applied", e);
            });
        };
        selectInRose();
        rosePinTimer.current = window.setInterval(() => {
          if (sequence !== roseSelectionSequence.current || !roseConnected) return;
          selectInRose();
        }, 350);
        // Keep the client's native selection in sync when its carousel is available. Rose's
        // explicit ID selection above remains authoritative for unowned skins.
        if (!chroma) {
          void selectSkinInClient(baseSkin.id, baseSkin.name).catch((e: unknown) => {
            console.info("[Hexcore] League did not accept the skin selection; Rose has the requested ID.", e);
          });
        }
      } else {
        await calls.skin(id);
      }
    })().catch((e) => notify.error(t("Could not change the skin"), errorMessage(e)));
  };
  const show = (i: number, sound?: SoundName) => {
    const next = wrapAt(i, n);
    if (!n || next === at) return;
    const by = carouselStep(at, next, n);
    setPos(pos + by);
    playSound(by > 0 ? "skinForward" : "skinBack");
    if (sound) playSound(sound);
    const s = skins[next];
    const selectedId = roseConnected
      ? (roseRequestedSkinId.current ?? skins[chosenAt]?.id)
      : skins[chosenAt]?.id;
    if (s?.unlocked && s.id !== selectedId) pickSkin(s.id, s);
  };
  // "View Abilities": the abilities in the skins' place, for the champion they were opened on.
  const abilities = useAbilities(championId);
  const [abilitiesOf, setAbilitiesOf] = useState(0);
  const viewing = !!abilities && abilitiesOf === championId;

  const tiles = carouselOffsets(at, n).map((o) => ({ o, v: pos + o, i: wrapAt(pos + o, n) }));

  return (
    <>
      {/* The client's ring round the skin: a dashed circle behind the splash, gold arcs at its sides. */}
      <img
        aria-hidden
        src={CS_ART.ringDashed}
        alt=""
        className="pointer-events-none absolute left-[355px] top-[10px] h-[570px] w-[570px] opacity-60"
        // Clear of the header above and of the skin's name and dots below.
        style={{ WebkitMaskImage: "linear-gradient(to bottom, transparent 70px, #000 130px, #000 400px, transparent 465px)", maskImage: "linear-gradient(to bottom, transparent 70px, #000 130px, #000 400px, transparent 465px)" }}
      />
      <img aria-hidden src={CS_ART.ringInner} alt="" className="pointer-events-none absolute left-[318px] top-[92px] h-[404px] w-[83px]" />
      <img aria-hidden src={CS_ART.ringInner} alt="" className="pointer-events-none absolute left-[879px] top-[92px] h-[404px] w-[83px] -scale-x-100" />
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
      {abilities && <AbilitiesButton viewing={viewing} onClick={() => setAbilitiesOf(viewing ? 0 : championId)} />}
      <AnimatePresence initial={false}>
        {viewing ? (
          <motion.div key="abilities" {...SWITCH}>
            <AbilityPreviews abilities={abilities} />
          </motion.div>
        ) : (
          <motion.div key="skins" {...SWITCH}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={viewed?.name ?? championName}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="pointer-events-none absolute inset-x-0 top-[460px] text-center font-display text-[18px] font-bold italic tracking-[0.025em] text-gold-1 [text-shadow:0_0_6px_rgb(var(--hex-black)/.9)]"
              >
                {viewed && !viewed.isBase ? viewed.name : championName}
              </motion.div>
            </AnimatePresence>
            {n > 1 && (
              <div data-sound="none" className="absolute inset-x-0 top-[488px] flex items-center justify-center">
                {/* The client's fine lines out from the dots, both ways. */}
                <span aria-hidden className="mr-[8px] h-px w-[76px] bg-gradient-to-l from-gold-5 to-transparent" />
                {skins.map((s, i) => (
                  <button key={s.id} type="button" title={s.name} aria-label={s.name} aria-current={i === at || undefined} onClick={() => show(i, "skinDot")} className="group/dot flex h-[14px] w-[13px] items-center justify-center">
                    <span className={`block h-[6px] w-[6px] rounded-full border transition-colors duration-200 ${i === at ? "border-gold-2 bg-gold-2" : "border-gold-4 bg-transparent group-hover/dot:border-gold-1 group-hover/dot:bg-gold-1/60"}`} />
                  </button>
                ))}
                <span aria-hidden className="ml-[8px] h-px w-[76px] bg-gradient-to-r from-gold-5 to-transparent" />
              </div>
            )}
            {n > 0 && (
              <div data-sound="none" className="absolute inset-x-0 top-[512px] flex items-center justify-center gap-[14px]">
                <button type="button" onClick={() => show(n === 2 ? 0 : at - 1)} disabled={n < 2 || (n === 2 && at === 0)} aria-label={t("Previous")} className="text-gold-2 transition-[color,opacity] hover:text-gold-1 disabled:opacity-30">
                  <ChevronLeft size={26} strokeWidth={1.5} />
                </button>
                {/* The skin you look at always stands in the middle, however few there are. */}
                <div className="relative h-[64px] w-[460px]">
                  <AnimatePresence initial={false}>
                    {tiles.map(({ o, v, i }) => {
                      const s = skins[i]!;
                      const center = o === 0;
                      const place = tilePlace(o);
                      const side = Math.sign(o) * 40;
                      return (
                        <motion.button
                          key={v}
                          initial={{ ...place, left: place.left + side, opacity: 0 }}
                          animate={{ ...place, opacity: 1 }}
                          exit={{ opacity: 0 }}
                          type="button"
                          title={s.unlocked ? s.name : `${s.name} · ${t("Not owned")}`}
                          onClick={() => show(i, "skinTile")}
                          onMouseEnter={() => !center && playSound("gridHover")}
                          transition={{ duration: 0.22, ease: EASE }}
                          className={`absolute border transition-[border-color,filter] duration-150 ${center ? "z-[1] cursor-default" : "hover:brightness-125"} ${(center && s.unlocked) || i === chosenAt ? "border-gold-2" : "border-[#3c3c41] hover:border-gold-2"}`}
                        >
                          <span className="absolute inset-0 overflow-hidden">
                            <GameImage
                              src={s.tilePath ? lcuAssetUrl(s.tilePath) : skinSplashUrl(s.id)}
                              alt=""
                              className={`h-full w-full object-cover transition-[filter] duration-200 ${s.unlocked ? "" : center ? "brightness-[0.35]" : "brightness-50 grayscale-[0.5]"}`}
                            />
                          </span>
                          {/* Not owned: the client's lock on the tile's lower edge; in the middle, a big one over it. */}
                          {!s.unlocked &&
                            (center ? (
                              <span className="absolute left-1/2 top-1/2 flex h-[30px] w-[30px] -translate-x-1/2 -translate-y-1/2 rotate-45 items-center justify-center border border-gold-2 bg-hex-black/60">
                                <Lock size={14} className="-rotate-45 text-gold-2" />
                              </span>
                            ) : (
                              <img src={CS_ART.skinLockSmall} alt="" className="pointer-events-none absolute -bottom-[15px] left-1/2 h-[30px] w-[30px] -translate-x-1/2" />
                            ))}
                        </motion.button>
                      );
                    })}
                  </AnimatePresence>
                </div>
                {/* On the lower edge of the skin in the middle, as in the client. */}
                {viewed && (
                  <div className="absolute left-1/2 top-[51px] z-10 -translate-x-1/2">
                    <ChromaPicker key={viewed.id} skin={viewed} ground={ground} selected={roseConnected ? (roseChosenSkinId ?? selectedSkinId) : selectedSkinId} onPick={pickSkin} />
                  </div>
                )}
                <button type="button" onClick={() => show(n === 2 ? 1 : at + 1)} disabled={n < 2 || (n === 2 && at === 1)} aria-label={t("Next")} className="text-gold-2 transition-[color,opacity] hover:text-gold-1 disabled:opacity-30">
                  <ChevronRight size={26} strokeWidth={1.5} />
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
